<script lang="ts">
	import Home from './Home.svelte';
	import RoomPage from './RoomPage.svelte';
	import Tip from './Tip.svelte';

	const room = /^\/r\/([a-z0-9]{8})\/?$/.exec(location.pathname)?.[1];
</script>

{#if room}
	<RoomPage id={room} />
{:else}
	<Home />
{/if}
<Tip />
