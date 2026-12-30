<script lang="ts">
	import { goto } from '$app/navigation';
	import ConnectServer from '$lib/ConnectServer.svelte';
	import { serverOnline } from '$lib/servers.svelte';

	// Connecting reloads the page, so this is where a success lands: move on home.
	$effect(() => {
		if (serverOnline()) goto('/', { replaceState: true });
	});
</script>

<svelte:head><title>Connect · ave</title></svelte:head>

<ConnectServer />
