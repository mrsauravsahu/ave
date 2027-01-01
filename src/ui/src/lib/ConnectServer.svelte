<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import { Spinner } from '$lib/components/ui/spinner'
  import Server from '@lucide/svelte/icons/server'
  import ServerOff from '@lucide/svelte/icons/server-off'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import {
    servers,
    activeServer,
    addServer,
    connectServer,
    normalizeUrl,
    probeServer,
    testServer,
    type ServerDetails,
  } from '$lib/servers.svelte'
  import ServerConfirmDialog from '$lib/ServerConfirmDialog.svelte'

  /**
   * What every screen but Settings shows while no ave server answers: nothing
   * else in the app works without one.
   */
  const SETUP_URL = 'https://github.com/mrsauravsahu/ave#running'

  const current = $derived(activeServer())
  // The page's own address is where the app looks before anyone has chosen; to
  // a visitor that was never "their server", so it is not called lost.
  const lost = $derived(current && !current.sameOrigin ? current : null)

  let input = $state('')
  let busy = $state<'test' | 'retry' | null>(null)
  let error = $state('')
  /** A server that answered and waits for a yes before it is added. */
  let found = $state<ServerDetails | null>(null)
  const listed = $derived(servers.some((s) => s.url === found?.url))

  async function test(e: SubmitEvent) {
    e.preventDefault()
    error = ''
    const url = normalizeUrl(input)
    if (!url) {
      error = 'Enter your server’s address.'
      return
    }
    busy = 'test'
    const server = await probeServer(url)
    busy = null
    if (!server) {
      error = `No answer from ${url}. Check that the server is running and that this device can reach it.`
    } else if (server.type === 'on-device') {
      error =
        'That server only offers this phone’s camera files. Enter the address of the machine that does the editing.'
    } else {
      found = server
    }
  }

  function connect() {
    if (!found) return
    const server = addServer(found)
    found = null
    if (server.id === activeServer()?.id) window.location.reload()
    else connectServer(server.id)
  }

  async function retry() {
    if (!current) return
    error = ''
    busy = 'retry'
    const server = await testServer(current.id)
    busy = null
    // Reload, so that everything asked for at startup is asked again.
    if (server?.status === 'ok') window.location.reload()
    else error = 'Still no answer.'
  }
</script>

<!-- One column, controls as wide as the screen: on a phone this is the whole app. -->
<section class="mx-auto my-auto flex w-full max-w-sm flex-col items-center gap-4 py-4 text-center">
  <span class="grid size-12 place-items-center rounded-xl bg-muted" aria-hidden="true">
    {#if lost}<ServerOff size={22} />{:else}<Server size={22} />{/if}
  </span>
  <div class="flex flex-col gap-2">
    <h2 class="text-lg font-semibold tracking-tight">
      {lost ? 'Can’t reach your ave server' : 'Connect your ave server'}
    </h2>
    <p class="text-sm/relaxed text-balance text-muted-foreground">
      {#if lost}
        No answer from <span class="font-mono break-all">{lost.url}</span>. Check that it is running and that this
        device can reach it.
      {:else}
        ave runs on your own computer, and this app is its screen. Start the server on a Mac, Linux box or Raspberry Pi,
        then enter its address.
      {/if}
    </p>
  </div>

  <form class="flex w-full flex-col gap-2" onsubmit={test}>
    <label class="flex flex-col gap-1 text-left">
      <span class="text-xs">Server address</span>
      <Input
        class="h-11 w-full font-mono"
        type="text"
        inputmode="url"
        autocapitalize="none"
        autocorrect="off"
        placeholder="192.168.1.20:3000"
        bind:value={input}
      />
    </label>
    <Button type="submit" class="h-11 w-full" disabled={!!busy}>
      {#if busy === 'test'}<Spinner class="size-3.5" />{/if}
      Test
    </Button>
  </form>

  {#if error}
    <p class="text-xs text-destructive" role="alert">{error}</p>
  {/if}

  {#if current}
    <Button variant="outline" class="h-11 w-full" onclick={retry} disabled={!!busy}>
      {#if busy === 'retry'}<Spinner class="size-3.5" />{:else}<RotateCw size={14} />{/if}
      Try again
    </Button>
  {/if}

  <div class="flex flex-col items-center">
    <Button variant="link" href={SETUP_URL} target="_blank" rel="noreferrer">How to set up a server</Button>
    <Button variant="link" href="/settings">Saved servers in Settings</Button>
  </div>
</section>

{#if found}
  <ServerConfirmDialog
    title={listed ? 'Connect to this server?' : 'Add this server?'}
    server={found}
    confirmLabel={listed ? 'Connect' : 'Add and connect'}
    onconfirm={connect}
    oncancel={() => (found = null)}
  />
{/if}
