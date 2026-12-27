<script module lang="ts">
	export const order = 20;
</script>

<script lang="ts">
	import type { ViewThing } from '../../worker/protocol';
	import type { Fixed } from '../../worker/fields';
	import { GM, type Who } from '../../worker/tree';
	import Part from '../detail/Part.svelte';
	import Icon from '../Icon.svelte';
	import type { IconName } from '../icons';
	import Select, { type Option } from '../Select.svelte';
	import { t } from '../text';
	import WhoPick from '../WhoPick.svelte';
	import type { SectionProps } from '.';

	let { game, thing }: SectionProps = $props();

	const uid = $props.id();
	const view = $derived(game.conn.view!);
	const holder = $derived(thing.parent ? game.things.get(thing.parent) : undefined);

	/** Everywhere it could go, so that moving never needs a drag. */
	const places = $derived.by(() => {
		const out: Option[] = [];
		const walk = (at: ViewThing, depth: number) => {
			if (at.id === thing.id) return;
			out.push({ value: at.id, label: at.name, icon: at.kind, depth });
			for (const x of game.holds(at.id)) if (x.kind !== 'move') walk(x, depth + 1);
		};
		const room = game.things.get(view.room);
		if (room && thing.take) walk(room, 0);
		return out;
	});
	const owners = $derived([
		{
			value: '',
			label: holder?.owner
				? t('{owner}, as its holder', { owner: game.nameOf(holder.owner) })
				: t('Nobody')
		},
		...(game.me.gm ? [{ value: GM, label: t('GM') }] : []),
		...view.people.filter((p) => !p.gm).map((p) => ({ value: p.id, label: p.name }))
	]);
	const leads = $derived(
		thing.kind === 'scene' &&
			game.me.gm &&
			(!!thing.lead || game.holds(thing.id).some((x) => x.kind === 'scene'))
	);

	const nobody = $derived(game.me.gm ? t('GM only') : t('Me and the GM'));
	/** Who, in a word or by their names. */
	const named = (who: Fixed<Who>) =>
		who === 'all' ? t('Everyone') : who.map((p) => game.nameOf(p)).join(', ') || nobody;
</script>

{#snippet who(icon: IconName, title: string, whom: Fixed<Who>)}
	<span class="who" data-tip={t('{what}: {who}', { what: title, who: named(whom) })}>
		<Icon name={icon} />
		{#if whom !== 'all'}{whom.length || t('GM')}{/if}
	</span>
{/snippet}

{#snippet glance()}
	{#if thing.owner}<span class="owner">{game.nameOf(thing.owner)}</span>{/if}
	{#if thing.seen && thing.open}
		{@render who(thing.seen === 'all' ? 'eye' : 'hidden', t('Seen by'), thing.seen)}
		{@render who(thing.open === 'all' ? 'unlock' : 'lock', t('Opened by'), thing.open)}
	{/if}
{/snippet}

{#if thing.kind !== 'room'}
	<Part id="access" title={t('Place and access')} {glance}>
		<div class="line">
			{#if thing.take}
				<label for="{uid}-in">{t('Inside')}</label>
				<Select
					id="{uid}-in"
					value={thing.parent}
					options={places}
					onpick={(to) => game.send({ t: 'move', id: thing.id, to })}
				/>
			{:else}
				<span class="label">{t('Inside')}</span><span class="value">{holder?.name}</span>
			{/if}
		</div>
		<div class="line">
			{#if thing.edit}
				<label for="{uid}-owner">{t('Owner')}</label>
				<Select
					id="{uid}-owner"
					value={thing.ownerSet ? thing.owner : ''}
					options={owners}
					onpick={(owner) => game.send({ t: 'owner', id: thing.id, owner: owner || null })}
				/>
			{:else}
				<span class="label">{t('Owner')}</span>
				<span class="value">{game.nameOf(thing.owner)}</span>
			{/if}
		</div>
		{#if thing.edit && thing.seen && thing.open}
			<WhoPick
				{game}
				title={t('Seen by')}
				who={thing.seen}
				nobody={game.me.gm ? t('GM only') : t('Me and the GM')}
				pick={(who) => game.send({ t: 'seen', id: thing.id, who })}
			/>
			<WhoPick
				{game}
				title={t('Opened by')}
				who={thing.open}
				nobody={game.me.gm ? t('Its owner only') : t('Me and the GM')}
				pick={(who) => game.send({ t: 'open', id: thing.id, who })}
			/>
		{/if}
		{#if leads}
			<WhoPick
				{game}
				title={t('Led by')}
				who={thing.lead ?? []}
				nobody={t('GM only')}
				pick={(who) => game.send({ t: 'lead', id: thing.id, who })}
			/>
		{/if}
	</Part>
{/if}

<style>
	.owner {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 3px;
	}
</style>
