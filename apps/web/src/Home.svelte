<script lang="ts">
	import { DICE_RULES, type Listed } from '../worker/protocol';
	import { ACCOUNTS, account, label, myRooms, remember } from './accounts';
	import Icon from './Icon.svelte';
	import Select from './Select.svelte';

	let systems = $state<Listed[]>([]);
	let me = $state(account.get() ?? ACCOUNTS[0]);
	let busy = $state('');
	let error = $state('');
	let over = $state(false);
	let picker: HTMLInputElement;
	const rooms = myRooms();
	const DOWN = 'The server is not answering.';

	fetch('/api/systems')
		.then(async (r) => {
			const body = await r.json();
			if (r.ok) systems = body;
			else error = body.error;
		})
		.catch(() => (error = DOWN));

	async function make(from: { system: string } | { file: string }) {
		if (busy) return;
		busy = 'system' in from ? from.system : 'file';
		error = '';
		try {
			const r = await fetch('/api/rooms', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ...from, as: me })
			});
			const body = await r.json();
			if (!r.ok) return (error = body.error);
			account.set(me);
			remember({ id: body.id, system: '', made: Date.now() });
			location.href = `/r/${body.id}`;
		} catch {
			error = DOWN;
		} finally {
			busy = '';
		}
	}

	async function open(files: FileList | null | undefined) {
		if (files?.[0]) await make({ file: await files[0].text() });
	}

	/** Today by its time, any other day by its date. */
	const when = (at: number) => {
		const d = new Date(at);
		return d.toDateString() === new Date().toDateString()
			? `today, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
			: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
	};
</script>

<svelte:head><title>HarnessTRPG</title></svelte:head>
<svelte:window
	ondragover={(e) => {
		e.preventDefault();
		over = !!e.dataTransfer?.types.includes('Files');
	}}
	ondragleave={(e) => (over = !!e.relatedTarget)}
	ondrop={(e) => {
		e.preventDefault();
		over = false;
		void open(e.dataTransfer?.files);
	}}
/>

<div class="lobby">
	<header>
		<h1>Harness<br />TRPG</h1>
		<p>A table for roleplaying games. Your group brings the rules.</p>

		<div class="line me">
			<label for="me">You are</label>
			<Select
				id="me"
				value={me}
				options={ACCOUNTS.map((a) => ({ value: a, label: label(a) }))}
				onpick={(a) => (me = a)}
			/>
		</div>

		<h2>Your rooms</h2>
		{#if rooms.length}
			<ul>
				{#each rooms as r (r.id)}
					<li>
						<a href="/r/{r.id}" onclick={() => account.set(me)}>
							<b class="names">{r.system || 'Room'}</b>
							<span class="muted">{when(r.made)}</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">None in this browser yet.</p>
		{/if}
	</header>

	<main class="desk" class:over>
		<div class="top">
			<h2>Start a room</h2>
			<p>You will be its GM. Send its link to your players.</p>
			<button class="btn" disabled={!!busy} onclick={() => picker.click()}>
				<Icon name="file" />Open a system file
			</button>
			<input
				bind:this={picker}
				type="file"
				accept=".json,application/json"
				hidden
				onchange={(e) => {
					void open(e.currentTarget.files);
					e.currentTarget.value = '';
				}}
			/>
		</div>
		{#if error}<p class="notice" role="alert">{error}</p>{/if}
		<div class="shelf">
			{#each systems as s (s.id)}
				<button
					class="book"
					class:saved={s.by}
					class:blank={!s.cover}
					disabled={!!busy}
					data-system={s.id}
					onclick={() => make({ system: s.id })}
				>
					<span class="title names">{s.name}</span>
					<span class="rules">{DICE_RULES[s.dice]}</span>
					<span class="art">
						{#if s.cover}<img src={s.cover} alt="" />{/if}
					</span>
					<span class="foot">
						<span>{s.by ? `${label(s.by)}, ${when(s.at!)}` : ''}</span>
						<b>{busy === s.id ? 'Opening…' : 'Make a room'}</b>
					</span>
				</button>
			{/each}
		</div>
		{#if over}<p class="drop names">Drop the file to open its table</p>{/if}
	</main>
</div>

<style>
	.lobby {
		display: grid;
		grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
		min-height: 100dvh;
	}
	header {
		padding: 40px 32px;
		border-right: 1px solid var(--ink);
	}
	h1 {
		margin-bottom: 14px;
		font-size: 58px;
		line-height: 0.92;
		letter-spacing: -0.02em;
	}
	header > p {
		font-size: 17px;
	}
	h2 {
		font-size: 24px;
	}
	header h2 {
		margin-top: 36px;
		padding-bottom: 6px;
		border-bottom: 2px solid var(--ink);
	}
	h2 + p {
		margin-top: 8px;
	}
	.me {
		margin-top: 24px;
	}
	.me label {
		width: 56px;
	}
	li a {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 9px 6px;
		border-bottom: 1px solid var(--hair);
		text-decoration: none;
	}
	li a:hover {
		background: var(--ink);
		color: var(--paper);
	}
	li a:hover span {
		color: inherit;
	}
	li b {
		flex: 1;
		font-size: 18px;
		overflow-wrap: anywhere;
	}
	li span {
		flex: none;
	}
	main {
		position: relative;
		padding: 40px clamp(16px, 4vw, 56px) 64px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 8px 18px;
	}
	.top h2,
	.top p {
		background: var(--desk);
	}
	.top p {
		flex: 1 1 260px;
		margin: 0;
		font-size: 17px;
	}
	.top .btn {
		align-self: center;
	}
	.top :global(svg) {
		width: 15px;
		height: 15px;
	}
	.notice {
		margin-top: 20px;
		padding: 12px 16px;
		border: 1px solid var(--red);
		background: var(--paper);
		font-size: 17px;
	}
	.shelf {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
		gap: 32px 28px;
		max-width: 1100px;
		margin-top: 32px;
	}
	/* The site's own books are bound in black, and people's in white. */
	.book {
		--cover: #141414;
		--print: #fff;
		display: flex;
		flex-direction: column;
		aspect-ratio: 3 / 4;
		overflow: hidden;
		border: 1px solid var(--ink);
		background: var(--cover);
		color: var(--print);
		box-shadow:
			inset 7px 0 0 -1px rgb(128 128 128 / 0.28),
			0 18px 26px -18px rgb(0 0 0 / 0.75);
		transition:
			transform 0.15s,
			box-shadow 0.15s;
	}
	.saved {
		--cover: var(--paper);
		--print: var(--ink);
	}
	.book:hover:not(:disabled),
	.book:focus-visible {
		box-shadow:
			inset 7px 0 0 -1px rgb(128 128 128 / 0.28),
			0 30px 34px -20px rgb(0 0 0 / 0.8);
		transform: translateY(-5px);
	}
	.title {
		display: -webkit-box;
		padding: 18px 16px 0 22px;
		overflow: hidden;
		font-size: 31px;
		line-height: 1.02;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow-wrap: anywhere;
	}
	.rules {
		padding: 8px 16px 14px 22px;
		opacity: 0.8;
	}
	.art {
		flex: 1;
		min-height: 0;
		margin-left: 6px;
		overflow: hidden;
	}
	.art img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* With no picture, squared paper waiting for a map. */
	.blank .art {
		background:
			linear-gradient(rgb(128 128 128 / 0.35) 1px, transparent 1px) 0 0 / 22px 22px,
			linear-gradient(90deg, rgb(128 128 128 / 0.35) 1px, transparent 1px) 0 0 / 22px 22px;
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 42px;
		padding: 0 14px 0 22px;
	}
	.foot span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.foot b {
		flex: none;
		text-decoration: underline 2px var(--red);
		text-underline-offset: 4px;
	}
	.book:hover:not(:disabled) .foot {
		background: var(--red);
		color: var(--on-red);
	}
	.book:hover:not(:disabled) .foot b {
		text-decoration-color: transparent;
	}
	.drop {
		position: absolute;
		inset: 12px;
		display: grid;
		place-items: center;
		border: 3px dashed var(--red);
		background: var(--red-soft);
		font-size: 34px;
		text-align: center;
	}
	@media (max-width: 760px) {
		.lobby {
			grid-template-columns: minmax(0, 1fr);
		}
		header {
			padding: 24px 16px;
			border: 0;
			border-bottom: 1px solid var(--ink);
		}
		h1 {
			font-size: 46px;
		}
		header h2 {
			margin-top: 24px;
		}
		main {
			padding-top: 28px;
		}
		.shelf {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 18px 14px;
		}
		.title {
			padding: 14px 8px 0 16px;
			font-size: 23px;
		}
		.rules {
			padding: 6px 8px 10px 16px;
		}
		.foot {
			padding: 0 8px 0 16px;
		}
		.foot span:empty {
			display: none;
		}
		.saved .foot {
			flex-wrap: wrap;
			gap: 0 8px;
			padding-block: 6px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.book {
			transition: none;
		}
	}
</style>
