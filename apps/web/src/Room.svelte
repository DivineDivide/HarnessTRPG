<script lang="ts">
	import { untrack } from 'svelte';
	import { ACCOUNTS } from './accounts';
	import CharacterKeys from './CharacterKeys.svelte';
	import Chat from './chat/Chat.svelte';
	import Passing from './chat/Passing.svelte';
	import CopyKeys from './CopyKeys.svelte';
	import Detail from './Detail.svelte';
	import Asks from './claude/Asks.svelte';
	import Adding from './files/Adding.svelte';
	import FileKeys from './files/FileKeys.svelte';
	import { Game, PLAYGROUND } from './game.svelte';
	import Icon from './Icon.svelte';
	import Keys from './Keys.svelte';
	import { press, shortcut, written } from './shortcuts.svelte';
	import Notice from './Notice.svelte';
	import { t, told } from './text';
	import ThingButton from './ThingButton.svelte';
	import ThingKeys from './ThingKeys.svelte';
	import Tree from './Tree.svelte';
	import Window from './Window.svelte';

	let { id, person, onswitch }: { id: string; person: string; onswitch: () => void } = $props();

	// RoomPage remounts this for another account, so the first values are the only ones.
	const game = untrack(() => new Game(id, person));
	const { conn, desk, together, pointers } = game;
	$effect(() => () => game.close());

	const view = $derived(conn.view);
	const room = $derived(view && game.things.get(view.room));
	const windows = $derived(
		desk.wins.flatMap((win) => {
			const thing = game.things.get(win.id);
			return thing ? [{ win, thing }] : [];
		})
	);

	// A first visit opens the scene, and beside it the player's own character.
	let started = !desk.fresh;
	$effect(() => {
		if (!view || started || !desk.width) return;
		started = true;
		const things = [...game.things.values()];
		const mine = things.find((x) => x.kind === 'character' && x.owner === person);
		const scene = things.find((x) => x.kind === 'scene');
		if (mine && !desk.narrow) game.open(mine.id, { x: desk.width - 324, y: 40 });
		if (scene) game.open(scene.id, { x: 84, y: 40 });
		if (mine) desk.selected = mine.id;
	});

	$effect(() => {
		if (conn.status === 'out') onswitch();
	});
	$effect(() => desk.keep());
	$effect(() => {
		if (view && game.chatting) untrack(() => game.read());
	});

	// Also when the room is back, since it knows nothing of a page that comes anew.
	$effect(() => {
		if (conn.status === 'open') together.open(windows.map((w) => w.win.id));
	});
	$effect(() => pointers.want(together.others.length > 0 && !desk.narrow));

	const undo = () => game.ask({ t: 'undo' });
	const redo = () => game.ask({ t: 'redo' });
	$effect(() => shortcut({ keys: 'mod+z', does: t('Take back your last change'), run: undo }));
	$effect(() => shortcut({ keys: 'mod+shift+z', does: t('Do it again'), run: redo }));
	$effect(() => shortcut({ keys: 'mod+y', run: redo }));
</script>

<svelte:window
	onresize={() => desk.resized()}
	onkeydown={press}
	onfocusin={(e) => together.focus(e.target)}
	onfocusout={(e) => together.focus(e.relatedTarget)}
	oninput={(e) => together.type(e.target)}
	onpointermove={(e) => pointers.from(e)}
/>
<svelte:document onpointerleave={() => pointers.off()} />
<svelte:head><title>{room ? `${room.name} · HarnessTRPG` : 'HarnessTRPG'}</title></svelte:head>

{#snippet news()}
	<span class="news" aria-label={t('{n} new', { n: game.unread })}>
		{game.unread > 99 ? '99+' : game.unread}
	</span>
{/snippet}

{#if !view || conn.status === 'gone'}
	<main class="waiting desk">
		<div>
			{#if conn.status === 'gone'}
				<h1>{told(conn.over)}</h1>
				<a class="btn" href="/">{t('Back to the lobby')}</a>
			{:else}
				<h1>{game.notice?.text ?? t('Joining the room…')}</h1>
			{/if}
		</div>
	</main>
{:else}
	<div class="room" class:left={desk.left} class:right={desk.right}>
		<nav class="pane" class:shut={!desk.left} aria-label={t('Things')}>
			<header>
				{#if desk.left}
					<a class="quiet" href="/" aria-label={t('Lobby')} data-tip={t('Lobby')}>
						<Icon name="back" />
					</a>
					<span class="who">
						{view.me.gm ? t('{name} (GM)', { name: game.nameOf(person) }) : game.nameOf(person)}
					</span>
					{#if ACCOUNTS.length}
						<button
							class="quiet"
							aria-label={t('Play as someone else')}
							data-tip={t('Play as someone else')}
							onclick={onswitch}
						>
							<Icon name="swap" />
						</button>
					{/if}
				{/if}
				<button
					class="quiet"
					aria-label={desk.left ? t('Hide the tree') : t('Show the tree')}
					data-tip={desk.left ? t('Hide the tree') : t('Show the tree')}
					onclick={() => desk.toggle('left')}
				>
					<Icon name="pane" />
				</button>
			</header>
			{#if desk.left}<Tree {game} />{/if}
		</nav>

		<main
			class="playground desk"
			data-drop={PLAYGROUND}
			bind:clientWidth={desk.width}
			bind:clientHeight={desk.height}
		>
			{#if !windows.length}
				<p class="hint">{t('Double-click a thing in the tree, or drag it here.')}</p>
			{/if}
			{#each windows as { win, thing } (win.id)}<Window {game} {win} {thing} />{/each}
			{#if desk.snap}
				<div
					class="snap"
					style:left="{desk.snap.x}px"
					style:top="{desk.snap.y}px"
					style:width="{desk.snap.w}px"
					style:height="{desk.snap.h}px"
				></div>
			{/if}
			{#if game.passing}
				{#key game.passing.n}<Passing {game} line={game.passing} />{/key}
			{/if}
		</main>

		<aside class="pane side" class:shut={!desk.right} aria-label={t('Detail')}>
			<header>
				<button
					class="quiet flip"
					aria-label={desk.right ? t('Hide the detail') : t('Show the detail')}
					data-tip={desk.right ? t('Hide the detail') : t('Show the detail')}
					onclick={() => desk.toggle('right')}
				>
					<Icon name="pane" />
					{#if !desk.right && game.unread}{@render news()}{/if}
				</button>
				{#if desk.right}
					<span class="tabs">
						<button aria-pressed={!desk.chat} onclick={() => (desk.chat = false)}>
							{t('Detail')}
						</button>
						<button aria-pressed={desk.chat} onclick={() => (desk.chat = true)}>
							{t('Chat')}
							{#if !desk.chat && game.unread}{@render news()}{/if}
						</button>
					</span>
					<button
						class="quiet"
						aria-label={t('Take back your last change')}
						data-tip="{t('Take back your last change')} ({written('mod+z')})"
						onclick={undo}
					>
						<Icon name="undo" />
					</button>
					<button
						class="quiet"
						aria-label={t('Do it again')}
						data-tip="{t('Do it again')} ({written('mod+shift+z')})"
						onclick={redo}
					>
						<Icon name="redo" />
					</button>
					<Keys />
				{/if}
			</header>
			{#if desk.right}
				<div class="detail" hidden={desk.chat}>
					{#if game.selected}
						{#key game.selected.id}<Detail {game} thing={game.selected} />{/key}
					{/if}
				</div>
				<Chat {game} shown={desk.chat} />
			{/if}
		</aside>
	</div>

	<Adding {game} />
	<FileKeys {game} taking={game.taking} pick={(files) => game.taking.take(files)} />
	<Asks {game} />
	<Notice {game} />
	<CharacterKeys {game} />
	<CopyKeys {game} />
	<ThingKeys {game} />

	{#if game.carried && !game.carried.land?.at}
		<div
			class="ghost"
			class:between={game.carried.land?.gap}
			style:left="{game.carried.x}px"
			style:top="{game.carried.y}px"
		>
			<ThingButton {game} thing={game.carried.thing} look="icon" />
		</div>
	{/if}
{/if}

<style>
	.waiting {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		padding: 16px;
	}
	.waiting div {
		padding: 28px 32px;
		border: var(--edge);
		background: var(--paper);
	}
	.waiting h1 {
		font-size: 26px;
	}
	.waiting a {
		margin-top: 16px;
	}
	.room {
		--tree: 250px;
		--detail: 330px;
		--shut: 44px;
		display: grid;
		grid-template: minmax(0, 1fr) / var(--shut) minmax(0, 1fr) var(--shut);
		height: 100dvh;
		overflow: hidden;
	}
	.room.left {
		grid-template-columns: var(--tree) minmax(0, 1fr) var(--shut);
	}
	.room.right {
		grid-template-columns: var(--shut) minmax(0, 1fr) var(--detail);
	}
	.room.left.right {
		grid-template-columns: var(--tree) minmax(0, 1fr) var(--detail);
	}
	.pane {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border-right: var(--edge);
		background: var(--paper);
	}
	.side {
		border: 0;
		border-left: var(--edge);
	}
	.pane header {
		display: flex;
		flex: none;
		align-items: center;
		gap: 2px;
		height: 44px;
		padding: 0 6px;
		border-bottom: 1px solid var(--hair);
	}
	.shut header {
		justify-content: center;
		padding: 0;
	}
	.who {
		flex: 1;
		padding: 0 4px;
		overflow: hidden;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.flip :global(svg) {
		transform: scaleX(-1);
	}
	.playground {
		position: relative;
		overflow: hidden;
		/* Windows stack among themselves, never over the panes. */
		isolation: isolate;
	}
	.hint {
		position: absolute;
		inset: 0;
		width: max-content;
		max-width: calc(100% - 24px);
		height: max-content;
		margin: auto;
		padding: 10px 16px;
		border: 1px dashed var(--muted);
		background: var(--desk);
		text-align: center;
	}
	.snap {
		position: absolute;
		z-index: 2147483646;
		border: 2px solid var(--red);
		background: var(--red-soft);
		opacity: 0.7;
		pointer-events: none;
	}
	.tabs {
		display: flex;
		flex: 1;
		align-self: stretch;
		min-width: 0;
	}
	.tabs button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 12px;
		color: var(--muted);
		font-weight: 700;
	}
	.tabs [aria-pressed='true'] {
		box-shadow: inset 0 -3px var(--red);
		color: var(--ink);
	}
	.news {
		display: inline-grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		border-radius: 9px;
		background: var(--red);
		color: var(--on-red);
		font: 700 12px/1 var(--text);
	}
	.quiet .news {
		margin-top: 3px;
	}
	.shut header:has(.news) {
		height: auto;
		padding: 7px 0;
	}
	.detail[hidden] {
		display: none;
	}
	.detail {
		flex: 1;
		padding: 12px 14px 16px;
		overflow: auto;
	}
	.ghost {
		position: fixed;
		z-index: 30;
		width: 84px;
		border: 1px solid var(--red);
		background: var(--paper);
		opacity: 0.92;
		transform: translate(-50%, -50%);
		pointer-events: none;
	}
	/* The line that shows where it goes is under it. */
	.ghost.between {
		opacity: 0.5;
	}
	.ghost :global(.thing) {
		width: 100%;
	}
	@media (max-width: 1000px) {
		.tabs button {
			padding: 0 7px;
		}
		.room {
			--tree: 200px;
			--detail: 270px;
		}
	}
	@media (max-width: 700px) {
		.room,
		.room.left,
		.room.right {
			grid-template-columns: var(--shut) minmax(0, 1fr) var(--shut);
		}
		.playground {
			grid-column: 2;
		}
		.pane:not(.shut) {
			position: absolute;
			z-index: 10;
			top: 0;
			bottom: 0;
			left: 0;
			width: min(320px, calc(100vw - 44px));
			box-shadow: 0 0 24px rgb(0 0 0 / 0.35);
		}
		.side:not(.shut) {
			right: 0;
			left: auto;
		}
		.side {
			grid-column: 3;
		}
	}
</style>
