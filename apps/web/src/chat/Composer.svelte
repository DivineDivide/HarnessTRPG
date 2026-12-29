<script lang="ts">
	import { isDice, speaks } from '../../worker/talk';
	import type { Game } from '../game.svelte';
	import Select from '../Select.svelte';
	import { t } from '../text';

	/** One box for words and for dice: which it is shows on its button as one types. */
	let { game, onsent }: { game: Game; onsent: () => void } = $props();
	const uid = $props.id();

	const { typing } = $derived(game);
	const view = $derived(game.conn.view!);
	const isGm = (person: string) => !!view.people.find((p) => p.id === person)?.gm;
	const voices = $derived(
		[...game.things.values()]
			.filter((x) => speaks(view.me, x, isGm))
			.map((x) => ({ value: x.id, label: x.name, icon: 'character' as const }))
	);
	const others = $derived(
		view.people
			.filter((p) => p.id !== view.me.id)
			.map((p) => ({ value: p.id, label: p.gm ? t('{name} (GM)', { name: p.name }) : p.name }))
	);
	// Whoever is gone, or no longer one's own, is let go of.
	const as = $derived(voices.some((o) => o.value === typing.as) ? typing.as : '');
	const to = $derived(others.some((o) => o.value === typing.to) ? typing.to : '');
	const rolls = $derived(isDice(typing.text));
	const overheard = $derived(rolls && !!to && !view.me.gm && !isGm(to));

	function submit(e: SubmitEvent) {
		e.preventDefault();
		const { text } = typing;
		if (!text.trim()) return;
		const from = rolls && game.selected?.inside ? game.selected.id : undefined;
		typing.text = typing.wrong = '';
		onsent();
		const m = { t: 'say' as const, text, from, ...(as && { as }), ...(to && { to }) };
		game.ask(m, (error) => {
			if (!error) return;
			// What was refused is there to mend, unless something else is being typed by now.
			typing.text ||= text;
			typing.wrong = game.worded(error);
		});
	}
</script>

<form onsubmit={submit}>
	<div class="who">
		{#if voices.length}
			<div>
				<label for="{uid}-as">{t('As')}</label>
				<Select
					id="{uid}-as"
					options={[{ value: '', label: game.nameOf(view.me.id) }, ...voices]}
					value={as}
					onpick={(v) => (typing.as = v)}
				/>
			</div>
		{/if}
		{#if others.length}
			<div>
				<label for="{uid}-to">{t('To')}</label>
				<Select
					id="{uid}-to"
					options={[{ value: '', label: t('everyone') }, ...others]}
					value={to}
					onpick={(v) => (typing.to = v)}
				/>
			</div>
		{/if}
	</div>
	<div class="box">
		<input
			aria-label={t('Say something, or roll')}
			placeholder={to ? t('Only {who} reads this', { who: game.nameOf(to) }) : t('Words, or 2d6+3')}
			data-tip={t(
				'.r rolls. .ra checks a number, or a field of the selected thing. .rh stays between you and the GM.'
			)}
			autocomplete="off"
			enterkeyhint="send"
			bind:value={typing.text}
			oninput={() => (typing.wrong = '')}
		/>
		<button class="btn" class:main={rolls}>{rolls ? t('Roll') : t('Say')}</button>
	</div>
	{#if overheard}<p class="muted">{t('The GM reads this roll too.')}</p>{/if}
	{#if typing.wrong}<p class="error" role="alert">{typing.wrong}</p>{/if}
</form>

<style>
	form {
		flex: none;
		padding: 6px 14px 12px;
		border-top: 1px solid var(--hair);
	}
	.who {
		display: flex;
		gap: 14px;
		margin-bottom: 4px;
		font-size: 13px;
	}
	.who > div {
		display: flex;
		flex: 0 1 50%;
		align-items: center;
		gap: 4px;
		min-width: 0;
	}
	.who label {
		flex: none;
		color: var(--muted);
	}
	.who :global(.select) {
		min-width: 0;
		border-color: transparent;
		font-weight: 600;
	}
	.box {
		display: flex;
		gap: 8px;
	}
	input {
		flex: 1;
		min-width: 0;
	}
	.btn {
		min-width: 60px;
	}
	p {
		padding: 4px 6px 0;
		font-size: 13px;
	}
</style>
