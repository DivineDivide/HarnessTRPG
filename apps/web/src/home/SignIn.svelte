<script lang="ts">
	// The only part of the site that runs Google's script, or Cloudflare's to try a room.
	import { Told } from 'engine/said';
	import type { Site } from '../../worker/site';
	import { account, api, script, why } from '../accounts';
	import { t, told } from '../text';
	import { say, type Words } from '../../worker/say';

	let { site, joining = false }: { site: Site; joining?: boolean } = $props();

	interface Google {
		accounts: {
			id: {
				initialize(o: { client_id: string; callback(r: { credential: string }): void }): void;
				renderButton(at: HTMLElement, look: Record<string, string | number>): void;
			};
		};
	}
	interface Turnstile {
		render(at: HTMLElement, o: Record<string, unknown>): string;
		remove(id: string): void;
	}
	const theirs = globalThis as unknown as { google: Google; turnstile: Turnstile };

	/** Their buttons would take the browser's language, beside a page in another. */
	const locale = document.documentElement.lang;
	let error = $state<Words>('');
	let trying = $state(false);
	let widget = $state<HTMLElement>();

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

	async function tryRoom() {
		error = '';
		trying = true;
		try {
			if (!theirs.turnstile)
				await script('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');
			const token = await new Promise<string>((ok, no) => {
				const failed = () => no(new Told(say('The check that you are a person did not run.')));
				const id = theirs.turnstile.render(widget!, {
					sitekey: site.trial,
					language: locale,
					callback: (token: string) => (ok(token), theirs.turnstile.remove(id)),
					'error-callback': () => (failed(), theirs.turnstile.remove(id), true)
				});
			});
			const { id } = await api<{ id: string }>('/api/try', 'POST', { token });
			// Under `vite dev` too, where a guest is known by their cookie as on the built site.
			account.set('');
			location.href = `/r/${id}`;
		} catch (e) {
			error = why(e);
			trying = false;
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
{#if site.trial && !joining}
	<p>{t('Or look around first, in a room of your own that is gone after a day.')}</p>
	<button class="btn" disabled={trying} onclick={tryRoom}>
		{trying ? t('Opening…') : t('Try a room')}
	</button>
	<div bind:this={widget}></div>
{/if}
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
