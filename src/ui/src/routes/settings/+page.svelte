<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Server from '@lucide/svelte/icons/server'
  import * as Card from '$lib/components/ui/card'
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import { Spinner } from '$lib/components/ui/spinner'
  import * as RadioGroup from '$lib/components/ui/radio-group'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import Plug from '@lucide/svelte/icons/plug'
  import Plus from '@lucide/svelte/icons/plus'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Smartphone from '@lucide/svelte/icons/smartphone'
  import AtSign from '@lucide/svelte/icons/at-sign'
  import AccountDescriptionForm from '$lib/AccountDescriptionForm.svelte'
  import AccountReelStyle from '$lib/AccountReelStyle.svelte'
  import { accounts, loadAccounts } from '$lib/accounts.svelte'
  import ReelSettings from '$lib/ReelSettings.svelte'
  import { addAccount, getLibrarySettings, saveLibrarySettings, type LibrarySettings } from '$lib/api'
  import {
    servers,
    activeServer,
    aiEnabled,
    activeDevice,
    connectServer,
    addServer,
    removeServer,
    testServer,
    probeServer,
    normalizeUrl,
    initServers,
    type AveServer,
    type ServerDetails,
  } from '$lib/servers.svelte'
  import ServerConfirmDialog from '$lib/ServerConfirmDialog.svelte'
  import { useConnection } from '$lib/connection.svelte'
  import { canKeepProxies, dropAllProxies, keptBytes } from '$lib/device-proxies'
  import { deviceOrigin, getDeviceInfo, setDeviceOrigin, type DeviceInfo } from '$lib/api'

  const connection = useConnection()

  let input = $state('')
  let testing = $state(false)
  let error = $state('')
  /** A server that answered and waits for a yes before it is added. */
  let found = $state<ServerDetails | null>(null)

  // The layout kicks this off too; calling again is a no-op after the first run.
  initServers()

  async function test() {
    if (testing) return
    error = ''
    const url = normalizeUrl(input)
    if (!url) {
      error = 'Enter a server address.'
      return
    }
    const known = servers.find((s) => s.url === url)
    if (known) {
      error = 'That server is already in the list.'
      testServer(known.id)
      return
    }
    testing = true
    found = await probeServer(url)
    testing = false
    if (!found) error = `No answer from ${url}. Check that the server is running and that this device can reach it.`
  }

  function add() {
    if (!found) return
    const server = addServer(found)
    found = null
    input = ''
    // Use it when nothing working is connected; a working connection is only
    // ever changed by the radio.
    const sameKind = server.type === 'on-device' ? activeDevice() : activeServer()
    if (sameKind?.status !== 'ok') connectServer(server.id)
  }

  let newAccount = $state('')
  let addingAccount = $state(false)
  let accountError = $state('')

  async function createAccount(e: SubmitEvent) {
    e.preventDefault()
    const name = newAccount.trim().replace(/^@/, '').toLowerCase()
    if (!name) return
    accountError = ''
    addingAccount = true
    try {
      accounts.all = await addAccount(name)
      newAccount = ''
    } catch (err) {
      accountError = err instanceof Error ? err.message : String(err)
    } finally {
      addingAccount = false
    }
  }

  /** The server whose removal waits for a yes. */
  let removing = $state<AveServer | null>(null)
  const removingConnected = $derived(
    !!removing && (removing.id === activeServer()?.id || removing.id === activeDevice()?.id),
  )

  function remove() {
    if (!removing) return
    const { id } = removing
    removing = null
    removeServer(id)
  }

  // --- This device -------------------------------------------------------
  // The On device tab appears only when the probe below answers `onDevice`, and
  // a failed probe is invisible on the Clips tab by design. So the probe is
  // shown here in full, error text included: on a phone there is no console to
  // fall back on, and "no chip" has several very different causes.
  let deviceUrlInput = $state(deviceOrigin())
  let deviceInfo = $state<DeviceInfo | null>(null)
  let deviceError = $state('')
  let deviceTesting = $state(false)

  async function testDevice() {
    deviceTesting = true
    deviceError = ''
    deviceInfo = null
    setDeviceOrigin(deviceUrlInput)
    deviceUrlInput = deviceOrigin()
    try {
      deviceInfo = await getDeviceInfo()
    } catch (err) {
      deviceError = err instanceof Error ? err.message : 'Could not reach it'
    }
    deviceTesting = false
  }

  testDevice()
  loadAccounts()

  // --- Proxies downloaded in the editor ----------------------------------
  let proxyBytes = $state(0)
  let proxyError = $state('')
  const readProxyBytes = () => keptBytes().then((n) => (proxyBytes = n))
  readProxyBytes().catch(() => {})
  async function clearProxies() {
    proxyError = ''
    try {
      await dropAllProxies()
      await readProxyBytes()
    } catch (err) {
      proxyError = err instanceof Error ? err.message : String(err)
    }
  }

  // Library switches, shared by the reel card and the per-account reel switch.
  let library = $state<LibrarySettings | null>(null)
  getLibrarySettings()
    .then((s) => (library = s))
    .catch(() => {})

  /** "" = default (on when described), "on", "off". */
  function reelMode(a: string) {
    const v = library?.autoReelsAccounts?.[a]
    return v === true ? 'on' : v === false ? 'off' : ''
  }
  async function setReelMode(a: string, mode: string) {
    library = await saveLibrarySettings({
      autoReelsAccounts: { [a]: mode === 'on' ? true : mode === 'off' ? false : null },
    })
  }
</script>

{#snippet group(slot: 'server' | 'device', heading: string)}
  {@const current = slot === 'server' ? activeServer() : activeDevice()}
  <h4 class="-mb-2 text-xs font-semibold text-muted-foreground">{heading}</h4>
  <RadioGroup.Root
    class="grid-cols-1"
    aria-label="Connected {heading.toLowerCase()}"
    value={current?.id ?? 'off'}
    onValueChange={(v) => connectServer(v === 'off' ? null : v, slot)}
  >
    <ul class="flex min-w-0 flex-col gap-2">
      {#each servers.filter((x) => (x.type === 'on-device' ? 'device' : 'server') === slot) as server (server.id)}
        {@const isActive = server.id === current?.id}
        <li class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted px-3 py-2">
          <RadioGroup.Item value={server.id} aria-label="Connect to {server.sameOrigin ? 'this origin' : server.url}" />
          <!-- Status dot: colour plus the word below, so it is not colour-only. -->
          <span
            class="h-2.5 w-2.5 shrink-0 rounded-full {server.status === 'ok'
              ? 'bg-success'
              : server.status === 'fail'
                ? 'bg-destructive'
                : 'bg-foreground/30'}"
            aria-hidden="true"
          ></span>
          <div class="min-w-48 flex-1">
            <div class="truncate font-mono text-sm">
              {server.sameOrigin ? 'This origin' : server.url}
            </div>
            <div class="truncate text-xs text-muted-foreground">
              {#if server.type}
                <span class="mr-1 rounded bg-background px-1 py-px text-[0.625rem] font-semibold uppercase">
                  {server.type}
                </span>
              {/if}
              {#if server.sameOrigin}<span class="font-mono">{server.url}</span> ·{/if}
              {#if server.status === 'ok'}
                {isActive ? 'Connected' : 'Not connected, answers'} — {server.app} v{server.version}
              {:else if server.status === 'fail'}
                Unreachable
              {:else}
                {isActive ? 'Connecting…' : 'Not connected'}
              {/if}
            </div>
          </div>
          <div class="ml-auto flex">
            <Button variant="ghost" size="xs" onclick={() => testServer(server.id)} title="Test connection">
              <Plug size={12} /> Test
            </Button>
            <Button
              variant="ghost"
              size="xs"
              class="text-destructive"
              onclick={() => (removing = server)}
              title="Remove server"
            >
              <Trash2 size={12} /> Remove
            </Button>
          </div>
        </li>
      {/each}
      <li>
        <label class="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-muted px-3 py-2">
          <RadioGroup.Item value="off" aria-label="Off" />
          <span class="min-w-0 flex-1">
            <span class="block text-sm">Off</span>
            <span class="block text-xs text-muted-foreground">
              {slot === 'server' ? 'Not connected to any server.' : 'Not connected to an on-device server.'}
            </span>
          </span>
        </label>
      </li>
    </ul>
  </RadioGroup.Root>
{/snippet}

<section class="mx-auto max-w-xl">
  <div class="mt-4 mb-2 flex items-center justify-between gap-2">
    <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Settings</h2>
  </div>

  <Card.Root>
    <Card.Content class="flex flex-col gap-4">
      <div>
        <h3 class="text-sm font-semibold">AVE servers</h3>
        <p class="mt-1 text-xs text-muted-foreground">
          The backends the app talks to. One server (a Mac or homelab box) and one on-device server (this phone's own)
          can be connected at the same time: picking another of the same kind disconnects the first, and Off disconnects
          that kind. A server's kind is what it says about itself when tested.
        </p>
      </div>

      <!-- Listed servers; the radio says which one is connected -->
      {#if servers.length === 0}
        <EmptyState
          compact
          icon={Server}
          title="No servers yet"
          description="Add the address of the machine running the AVE server to get started."
        />
      {:else}
        {@render group('server', 'Servers')}
        {#if servers.some((s) => s.type === 'on-device')}
          {@render group('device', 'On-device server')}
        {/if}
      {/if}

      <!-- Add a server -->
      <div class="flex items-end gap-2">
        <label class="flex flex-col gap-1 w-full">
          <span class="block mb-1 text-xs">Add a server</span>
          <Input
            class="w-full font-mono"
            type="text"
            inputmode="url"
            placeholder="192.168.200.229:3000"
            bind:value={input}
            onkeydown={(e) => e.key === 'Enter' && test()}
          />
        </label>
        <Button onclick={test} disabled={testing}>
          {#if testing}<Spinner class="size-3.5" />{:else}<Plug size={12} />{/if}
          Test
        </Button>
      </div>
      {#if error}
        <p class="text-xs text-destructive">{error}</p>
      {/if}
    </Card.Content>
  </Card.Root>

  <!-- What each account posts. The edit and reel planners read it, so their
	     picks fit the channel; the account in scope is listed first. -->
  {#if activeServer()}
    <Card.Root class="mt-3" id="accounts">
      <Card.Content class="flex flex-col gap-4">
        <div>
          <h3 class="flex items-center gap-1.5 text-sm font-semibold"><AtSign size={14} /> Accounts</h3>
          <p class="mt-1 text-xs text-muted-foreground">
            {#if aiEnabled()}
              What each account posts, in a sentence. GenAI edits and reels for its projects pick moments that fit. Each
              account's reel text defaults set the title and subtitle fonts, sizes and shadows its ready reels start
              from.
            {:else}
              The channels you post to. Each project belongs to one.
            {/if}
          </p>
        </div>
        {#if accounts.loaded && !accounts.all.length}
          <EmptyState
            compact
            icon={AtSign}
            title="No accounts yet"
            description="An account is a channel you post to. Each project belongs to one."
          />
        {/if}
        {#each
          [...accounts.all].sort((a, b) => Number(b === accounts.current) - Number(a === accounts.current)) as a (a)
        }
          <div>
            <div class="mb-1 flex flex-wrap items-center gap-2">
              <p class="flex-1 font-mono text-xs font-semibold">@{a}</p>
              {#if library && aiEnabled()}
                <label class="flex items-center gap-1 text-xs text-muted-foreground">
                  Ready reels
                  <NativeSelect
                    size="sm"
                    value={reelMode(a)}
                    onchange={(e) => setReelMode(a, (e.currentTarget as HTMLSelectElement).value)}
                  >
                    <option value="">
                      {(accounts.descriptions[a] ?? '').trim() ? 'On (described)' : 'Off until described'}
                    </option>
                    <option value="on">On</option>
                    <option value="off">Off</option>
                  </NativeSelect>
                </label>
              {/if}
            </div>
            {#if aiEnabled()}
              <AccountDescriptionForm account={a} />
              <AccountReelStyle account={a} />
            {/if}
          </div>
        {/each}
        <form class="flex items-end gap-2" onsubmit={createAccount}>
          <label class="flex w-full flex-col gap-1">
            <span class="mb-1 block text-xs">Add an account</span>
            <Input
              class="w-full font-mono"
              type="text"
              autocapitalize="none"
              placeholder="my_channel"
              bind:value={newAccount}
              disabled={!connection.online}
            />
          </label>
          <Button type="submit" disabled={addingAccount || !newAccount.trim() || !connection.online}>
            {#if addingAccount}<Spinner class="size-3.5" />{:else}<Plus size={14} />{/if}
            Add
          </Button>
        </form>
        {#if accountError}<p class="text-xs text-destructive">{accountError}</p>{/if}
      </Card.Content>
    </Card.Root>
  {/if}

  {#if library && aiEnabled()}<ReelSettings bind:settings={library} />{/if}

  <!-- Only meaningful on the phone, but shown everywhere: it is the one place
	     that says why the On device tab is or is not there. -->
  <Card.Root class="mt-3">
    <Card.Content class="flex flex-col gap-4">
      <div>
        <h3 class="flex items-center gap-1.5 text-sm font-semibold"><Smartphone size={14} /> This device</h3>
        <p class="mt-1 text-xs text-muted-foreground">
          An ave server running on this phone can offer the camera folder as clips. It is asked separately from the
          server above, and it only answers a browser on the same device.
        </p>
      </div>

      <div class="flex items-end gap-2">
        <label class="flex flex-col gap-1 w-full">
          <span class="block mb-1 text-xs">On-device server</span>
          <Input
            class="w-full font-mono"
            type="text"
            inputmode="url"
            placeholder="http://localhost:3000"
            bind:value={deviceUrlInput}
            onkeydown={(e) => e.key === 'Enter' && testDevice()}
          />
        </label>
        <Button variant="secondary" onclick={testDevice} disabled={deviceTesting}>
          {#if deviceTesting}<Spinner class="size-3.5" />{:else}<Plug size={12} />{/if}
          Test
        </Button>
      </div>

      <div class="rounded-lg border border-border bg-muted px-3 py-2 text-xs">
        {#if deviceTesting}
          <span class="text-muted-foreground">Asking {deviceUrlInput}…</span>
        {:else if deviceError}
          <p class="text-destructive">No on-device server: {deviceError}</p>
          <p class="mt-1 text-muted-foreground">
            Either nothing is listening there, or the server predates the gallery routes — pull and restart it (<span
              class="font-mono"
            >
              node src/server/index.js
            </span>
            has no reload).
          </p>
        {:else if deviceInfo?.onDevice}
          <p class="text-success">
            On device — the gallery is readable ({deviceInfo.roots.join(', ') || 'no folders'}).
          </p>
          <p class="mt-1 text-muted-foreground">The On device tab is on the Clips screen.</p>
        {:else if deviceInfo && !deviceInfo.available}
          <p class="text-warning">Answered, but it can see no gallery folder.</p>
          <p class="mt-1 text-muted-foreground">
            Run <span class="font-mono">termux-setup-storage</span>, or start it with
            <span class="font-mono">AVE_DEVICE_GALLERY=/sdcard/DCIM/DJI</span>.
          </p>
        {:else if deviceInfo}
          <p class="text-warning">Answered, but not as this device (reached over the network).</p>
          <p class="mt-1 text-muted-foreground">
            The camera folder is only served to a browser on the same phone, so use a loopback address.
          </p>
        {/if}
      </div>

      {#if canKeepProxies()}
        <div class="flex items-center gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm">Downloaded proxies</p>
            <p class="text-xs text-muted-foreground">
              {proxyBytes
                ? `${(proxyBytes / 1e6).toFixed(1)} MB, from every project and server`
                : 'None. Download them from Proxies in the editor.'}
            </p>
          </div>
          {#if proxyBytes}
            <Button variant="ghost" size="xs" class="text-destructive" onclick={clearProxies}>
              <Trash2 size={12} /> Remove all
            </Button>
          {/if}
        </div>
        {#if proxyError}<p class="text-xs text-destructive">{proxyError}</p>{/if}
      {/if}
    </Card.Content>
  </Card.Root>
</section>

{#if found}
  <ServerConfirmDialog
    title="Add this server?"
    server={found}
    confirmLabel="Add server"
    onconfirm={add}
    oncancel={() => (found = null)}
  />
{/if}

{#if removing}
  <ServerConfirmDialog
    title="Remove this server?"
    description={
      removingConnected
        ? 'You are connected to it, so ave will disconnect. Nothing on the server itself is deleted.'
        : 'It is taken off the list in this browser. Nothing on the server itself is deleted.'
    }
    server={removing}
    confirmLabel="Remove server"
    destructive
    onconfirm={remove}
    oncancel={() => (removing = null)}
  />
{/if}
