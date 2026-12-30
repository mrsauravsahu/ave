<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Spinner } from '$lib/components/ui/spinner';
	import EmptyState from '$lib/EmptyState.svelte';
	import Server from '@lucide/svelte/icons/server';
	import ServerOff from '@lucide/svelte/icons/server-off';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import {
		servers,
		activeServer,
		addServer,
		blockedAsInsecure,
		connectServer,
		normalizeUrl,
		removeServer,
		testServer
	} from '$lib/servers.svelte';

	/**
	 * What every screen but Settings shows while no ave server answers: nothing
	 * else in the app works without one.
	 */
	const SETUP_URL = 'https://github.com/mrsauravsahu/ave#running';

	const current = $derived(activeServer());
	// The page's own address is where the app looks before anyone has chosen; to
	// a visitor that was never "their server", so it is not called lost.
	const lost = $derived(current && !current.sameOrigin ? current : null);

	let input = $state('');
	let busy = $state<'connect' | 'retry' | null>(null);
	let error = $state('');

	async function connect(e: SubmitEvent) {
		e.preventDefault();
		error = '';
		const url = normalizeUrl(input);
		if (!url) {
			error = 'Enter your server’s address.';
			return;
		}
		if (blockedAsInsecure(url)) {
			error = `This page is on HTTPS, so the browser blocks a plain http:// server. Open ${url} in the browser instead, or give the server an HTTPS address (tailscale serve does this).`;
			return;
		}
		const known = servers.some((s) => s.url === url);
		const added = addServer(url);
		if (!added) {
			error = 'That address is not valid.';
			return;
		}
		busy = 'connect';
		const server = await testServer(added.id);
		busy = null;
		if (server?.status !== 'ok') {
			if (!known) removeServer(added.id);
			error = `No answer from ${url}. Check that the server is running and that this device can reach it.`;
		} else if (server.type === 'on-device') {
			error = 'That server only offers this phone’s camera files. Enter the address of the machine that does the editing.';
		} else if (server.id === activeServer()?.id) {
			window.location.reload();
		} else {
			connectServer(server.id);
		}
	}

	async function retry() {
		if (!current) return;
		error = '';
		busy = 'retry';
		const server = await testServer(current.id);
		busy = null;
		// Reload, so that everything asked for at startup is asked again.
		if (server?.status === 'ok') window.location.reload();
		else error = 'Still no answer.';
	}
</script>

<section class="mx-auto mt-4 flex max-w-md flex-col gap-4">
	<EmptyState icon={lost ? ServerOff : Server} title={lost ? 'Can’t reach your ave server' : 'Connect your ave server'}>
		{#snippet description()}
			{#if lost}
				No answer from <span class="font-mono break-all">{lost.url}</span>. Check that it is running and
				that this device can reach it.
			{:else}
				ave runs on your own computer, and this app is its screen. Start the server on a Mac, Linux box
				or Raspberry Pi, then enter its address.
			{/if}
		{/snippet}
		<Button variant="link" href={SETUP_URL} target="_blank" rel="noreferrer">How to set up a server</Button>
	</EmptyState>

	<form class="flex items-end gap-2" onsubmit={connect}>
		<label class="flex w-full flex-col gap-1">
			<span class="text-xs">Server address</span>
			<Input
				class="w-full font-mono"
				type="text"
				inputmode="url"
				autocapitalize="none"
				autocorrect="off"
				placeholder="192.168.1.20:3000"
				bind:value={input}
			/>
		</label>
		<Button type="submit" disabled={!!busy}>
			{#if busy === 'connect'}<Spinner class="size-3.5" />{/if}
			Connect
		</Button>
	</form>

	{#if error}
		<p class="text-xs text-destructive" role="alert">{error}</p>
	{/if}

	<div class="flex flex-wrap justify-center gap-2">
		{#if current}
			<Button variant="outline" onclick={retry} disabled={!!busy}>
				{#if busy === 'retry'}<Spinner class="size-3.5" />{:else}<RotateCw size={14} />{/if}
				Try again
			</Button>
		{/if}
		<Button variant="ghost" href="/settings">Saved servers in Settings</Button>
	</div>
</section>
