<script lang="ts">
	import type { ViewThing } from '../worker/protocol';
	import { GM, type Kind } from '../worker/tree';
	import { label } from './accounts';
	import FieldRow from './FieldRow.svelte';
	import type { Game } from './game.svelte';
	import Holds from './Holds.svelte';
	import Icon from './Icon.svelte';
	import { KIND_LABEL } from './icons';
	import RoomDetail from './RoomDetail.svelte';
	import Select, { type Option } from './Select.svelte';
	import WhoPick from './WhoPick.svelte';

	let { game, thing }: { game: Game; thing: ViewThing } = $props();

	const uid = $props.id();
	const view = $derived(game.conn.view!);
	const holder = $derived(thing.parent ? game.things.get(thing.parent) : undefined);
	const holds = $derived(game.holds(thing.id));
	const kinds = (Object.keys(KIND_LABEL) as Kind[]).filter((k) => k !== 'room');
	const whose = (id: string | undefined) => (!id ? 'Nobody' : id === GM ? 'GM' : label(id));
	let removing = $state(false);
	let key = $state('');
	let value = $state('');

	/** Everywhere it could go, so that moving never needs a drag. */
	const places = $derived.by(() => {
		const out: Option[] = [];
		const walk = (t: ViewThing, depth: number) => {
			if (t.id === thing.id) return;
			out.push({ value: t.id, label: t.name, icon: t.kind, depth });
			for (const x of game.holds(t.id)) if (x.kind !== 'move') walk(x, depth + 1);
		};
		const room = game.things.get(view.room);
		if (room && thing.take) walk(room, 0);
		return out;
	});
	const owners = $derived([
		{
			value: '',
			label: holder?.owner ? `${whose(holder.owner)}, as its holder` : 'Nobody'
		},
		...(game.me.gm ? [{ value: GM, label: 'GM' }] : []),
		...view.people.filter((p) => p.id !== view.gm).map((p) => ({ value: p.id, label: label(p.id) }))
	]);

	/** A thing just made is named first: its name is ready to type over. */
	function ready(el: HTMLInputElement) {
		if (game.made !== thing.id) return;
		game.made = '';
		el.focus();
		el.select();
	}

	function rename(e: Event & { currentTarget: HTMLInputElement }) {
		const name = e.currentTarget.value.trim();
		if (name && name !== thing.name) game.send({ t: 'rename', id: thing.id, name });
		else e.currentTarget.value = thing.name;
	}

	function addField(e: SubmitEvent) {
		e.preventDefault();
		if (!key.trim()) return;
		game.send({ t: 'field', id: thing.id, key, value });
		key = value = '';
	}
</script>

<p class="kind muted"><Icon name={thing.kind} />{KIND_LABEL[thing.kind]}</p>
{#if thing.edit}
	<input
		class="name names"
		aria-label="Name"
		autocomplete="off"
		value={thing.name}
		maxlength="80"
		{@attach ready}
		onchange={rename}
		onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
	/>
{:else}
	<h2 class="name">{thing.name}</h2>
{/if}

{#if thing.kind === 'room'}
	<RoomDetail {game} />
{:else}
	<div class="line">
		{#if thing.take}
			<label for="{uid}-in">Inside</label>
			<Select
				id="{uid}-in"
				value={thing.parent}
				options={places}
				onpick={(to) => game.send({ t: 'move', id: thing.id, to })}
			/>
		{:else}
			<span class="label">Inside</span><span class="value">{holder?.name}</span>
		{/if}
	</div>
	<div class="line">
		{#if thing.edit}
			<label for="{uid}-owner">Owner</label>
			<Select
				id="{uid}-owner"
				value={thing.ownerSet ? thing.owner : ''}
				options={owners}
				onpick={(owner) => game.send({ t: 'owner', id: thing.id, owner: owner || null })}
			/>
		{:else}
			<span class="label">Owner</span><span class="value">{whose(thing.owner)}</span>
		{/if}
	</div>
	{#if thing.edit && thing.seen && thing.open}
		<WhoPick
			{game}
			title="Seen by"
			who={thing.seen}
			nobody={game.me.gm ? 'GM only' : 'Me and the GM'}
			pick={(who) => game.send({ t: 'seen', id: thing.id, who })}
		/>
		<WhoPick
			{game}
			title="Opened by"
			who={thing.open}
			nobody={game.me.gm ? 'Its owner only' : 'Me and the GM'}
			pick={(who) => game.send({ t: 'open', id: thing.id, who })}
		/>
	{/if}
{/if}

{#if thing.inside}
	{#if thing.fields.length || thing.edit}
		<h3>Fields</h3>
		{#each thing.fields as f (f.key)}<FieldRow {game} {thing} field={f} removable />{/each}
	{/if}
	{#if thing.edit}
		<form onsubmit={addField}>
			<input
				aria-label="New field's name"
				placeholder="New field"
				autocomplete="off"
				bind:value={key}
			/>
			<input
				aria-label="New field's value"
				placeholder="50 or 9/12"
				autocomplete="off"
				bind:value
			/>
			<button class="quiet" aria-label="Add field" disabled={!key.trim()}>
				<Icon name="plus" />
			</button>
		</form>
	{/if}
	{#if holds.length || thing.edit}
		<h3>Holds</h3>
		<Holds {game} {thing} />
	{/if}
	{#if thing.edit}
		<div class="add" role="group" aria-label="Add to {thing.name}">
			{#each kinds as kind (kind)}
				<button
					aria-label="Add {KIND_LABEL[kind].toLowerCase()}"
					onclick={() => game.send({ t: 'add', parent: thing.id, kind })}
				>
					<Icon name="plus" />{KIND_LABEL[kind]}
				</button>
			{/each}
		</div>
	{/if}
{:else}
	<p class="muted">You can't look inside.</p>
{/if}

<div class="buttons end">
	{#if !game.desk.win(thing.id)}
		<button class="btn" onclick={() => game.open(thing.id)}>Open window</button>
	{/if}
	{#if thing.kind !== 'room'}
		{#if game.me.gm}
			<button class="btn" onclick={() => game.send({ t: 'show', id: thing.id })}>
				Show to everyone
			</button>
		{/if}
		{#if thing.edit}
			{#if holder?.edit}
				<button class="btn" onclick={() => game.send({ t: 'copy', id: thing.id })}>Copy</button>
			{/if}
			{#if removing}
				<button
					class="btn main"
					onclick={() => {
						removing = false;
						game.send({ t: 'remove', id: thing.id });
					}}
				>
					Remove {thing.name}{holds.length ? ' and all it holds' : ''}
				</button>
				<button class="btn" onclick={() => (removing = false)}>Keep it</button>
			{:else}
				<button class="btn" onclick={() => (removing = true)}>Remove…</button>
			{/if}
		{/if}
	{/if}
</div>

<style>
	.kind {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.kind :global(svg) {
		width: 15px;
		height: 15px;
	}
	.name {
		width: calc(100% + 12px);
		margin: 0 -6px 8px;
		padding: 2px 6px;
		border-color: transparent;
		font-size: 25px;
		overflow-wrap: anywhere;
		text-overflow: ellipsis;
	}
	form {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	form input:first-child {
		flex: 1.4;
		margin-left: -6px;
	}
	form input {
		flex: 1;
	}
	form :global(svg) {
		width: 14px;
		height: 14px;
	}
	form button:not(:disabled) {
		color: var(--red);
	}
	.add {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 1px;
		margin-top: 10px;
		border: 1px solid var(--hair);
		background: var(--hair);
	}
	.add button {
		display: flex;
		align-items: center;
		gap: 5px;
		min-height: var(--hit);
		padding: 0 8px;
		background: var(--paper);
	}
	@media (hover: hover) {
		.add button:hover {
			background: var(--ink);
			color: var(--paper);
		}
	}
	.add :global(svg) {
		width: 10px;
		height: 10px;
		stroke-width: 2.5;
	}
	.end {
		margin-top: 20px;
	}
</style>
