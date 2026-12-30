<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import Settings from '@lucide/svelte/icons/settings'
  import Film from '@lucide/svelte/icons/film'
  import Import from '@lucide/svelte/icons/import'
  import MessagesSquare from '@lucide/svelte/icons/messages-square'
  import Folder from '@lucide/svelte/icons/folder'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import '../app.css'
  import { page } from '$app/state'
  import { aiEnabled, initServers } from '$lib/servers.svelte'
  import { provideConnection } from '$lib/connection.svelte'
  import { header } from '$lib/header.svelte'
  import AccountSwitcher from '$lib/AccountSwitcher.svelte'
  import FullscreenButton from '$lib/FullscreenButton.svelte'
  import AccountDescriptionAsk from '$lib/AccountDescriptionAsk.svelte'
  import ConnectServer from '$lib/ConnectServer.svelte'
  import InstallPrompt from '$lib/InstallPrompt.svelte'
  import { Spinner } from '$lib/components/ui/spinner'
  import { loadAccounts } from '$lib/accounts.svelte'
  let { children } = $props()

  // Point requests at the connected server before the first one is made, and
  // probe it so Settings opens with its live status.
  initServers()
  // The account list backs both the switcher and project-name parsing, so it is
  // fetched once here rather than per screen.
  loadAccounts()

  // The top-level surfaces: Clips (the landing page), Ingest, Projects, and Chats
  // when the server has the AI features on.
  // Everything else is a push screen with a back arrow.
  const TABS = $derived([
    { href: '/', label: 'Clips', icon: Film },
    { href: '/ingest', label: 'Ingest', icon: Import },
    { href: '/projects', label: 'Projects', icon: Folder },
    ...(aiEnabled() ? [{ href: '/chats', label: 'Chats', icon: MessagesSquare }] : []),
  ])

  const isSettings = $derived(page.url.pathname === '/settings')
  const isConnect = $derived(page.url.pathname === '/connect')

  // Without a server the tabs still open, empty and with what needs one disabled,
  // so a visitor can look around. A screen further in has nothing to show, so it
  // offers to connect instead.
  // A server that has answered before is trusted while it is asked again, so a
  // returning user does not wait on every load.
  const connection = provideConnection()
  const isTop = $derived(TABS.some((t) => t.href === page.url.pathname))
  const needsServer = $derived(!connection.online && !connection.connecting && !isTop && !isSettings && !isConnect)
  // The connect screen is the setup itself, so it needs no reminder.
  const showSetup = $derived(!connection.online && !connection.connecting && !isConnect && !needsServer)
  // The editor fills the screen with its own bar; without a server it is not there.
  const isEditor = $derived(connection.online && page.url.pathname.endsWith('/editor'))

  const backHref = $derived(
    isEditor
      ? `/project/${page.params.name}`
      : page.url.pathname.startsWith('/project')
        ? '/projects'
        : page.url.pathname.startsWith('/ingest')
          ? '/ingest'
          : page.url.pathname.startsWith('/chats')
            ? '/chats'
            : '/',
  )
</script>

<div class="app-screen fixed inset-0 flex flex-col overflow-hidden bg-background">
  <!-- App bar — wordmark left, back arrow when nested. On a wide screen the
	     Clips/Projects links live up here, the traditional place; a phone keeps
	     the tab bar at the bottom, where a thumb can reach it.
	     pt uses the top safe-area inset: with viewport-fit=cover in an installed
	     app the content starts under the status bar, so the bar has to clear it
	     itself, or the wordmark sits behind the clock. -->
  <!-- The editor brings its own bar (back, project, undo, export): two bars
	     stacked over it took height from the preview and the timeline. -->
  {#if !isEditor}
    <header
      class="flex w-full items-center z-10 min-h-0 shrink-0 gap-2 border-b border-border bg-background px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      {#if !isTop && !isSettings}
        <Button variant="ghost" size="icon" href={backHref} aria-label="Back"><ArrowLeft size={18} /></Button>
      {/if}
      <a href="/" class="flex flex-col leading-none" aria-label="ave — home">
        <span class="text-[1.4375rem] font-extrabold leading-none tracking-tight">a<b class="text-primary">v</b>e</span>
        <span class="text-[0.6875rem] text-muted-foreground max-md:hidden">automated video editing</span>
      </a>
      <!-- Pushes the tabs and the settings gear to the right on every page. -->
      <span class="flex-1"></span>
      {#if header.action}
        <div class="hidden md:flex">{@render header.action()}</div>
      {/if}
      {#if isTop || isSettings}
        <nav class="hidden items-center gap-1 md:flex">
          {#each TABS as tab}
            <Button variant={page.url.pathname === tab.href ? 'secondary' : 'ghost'} href={tab.href}>
              <tab.icon size={14} /> {tab.label}
            </Button>
          {/each}
        </nav>
      {/if}
      <AccountSwitcher />
      {#if !isEditor}<FullscreenButton />{/if}
      {#if !isEditor}
        <Button
          variant={isSettings ? 'secondary' : 'ghost'}
          size="icon"
          href="/settings"
          aria-label="Settings"
          title="Settings"
        >
          <Settings class="h-5 w-5" aria-hidden="true" />
        </Button>
      {/if}
    </header>
  {/if}

  <InstallPrompt show={isTop} />

  {#if isEditor}
    <div class="min-h-0 flex-1 overflow-hidden">
      {@render children()}
    </div>
  {:else}
    <!-- relative, around the scroller: a page's floating button sits against the
		     bottom of this box, so it stays above the tab bar however tall that is. -->
    <div class="relative flex min-h-0 flex-1 flex-col">
      <div class="min-h-0 flex-1 overflow-y-auto">
        <!-- The connect screen centres itself in the whole height; other pages start at the top. -->
        <main
          class="mx-auto w-full max-w-[75rem] px-4 py-4 sm:px-6 lg:px-8 2xl:max-w-[96rem] {needsServer || isConnect
            ? 'flex min-h-full flex-col'
            : ''}"
        >
          {#if isSettings || isConnect}
            {@render children()}
          {:else if connection.connecting}
            <p class="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground" role="status">
              <Spinner class="size-4" /> Looking for your ave server…
            </p>
          {:else if needsServer}
            <ConnectServer />
          {:else}
            {#if connection.online && aiEnabled()}<AccountDescriptionAsk />{/if}
            <!-- A page loads its data as it opens, so it opens again if the server comes or goes. -->
            {#key connection.online}
              {@render children()}
            {/key}
          {/if}
        </main>
      </div>
    </div>
  {/if}

  <!-- Stays at the bottom, above the tab bar, until a server answers. With no tab
	     bar under it, it has to clear the home indicator itself. -->
  {#if showSetup}
    <div
      class="flex shrink-0 items-center gap-3 border-t border-border bg-muted px-4 pt-2 text-sm {isTop
        ? 'pb-2 md:pb-[max(0.5rem,env(safe-area-inset-bottom))]'
        : 'pb-[max(0.5rem,env(safe-area-inset-bottom))]'}"
    >
      <span class="min-w-0 flex-1">Set up your server to upload and edit.</span>
      <Button size="sm" href="/connect">Set up server</Button>
    </div>
  {/if}

  <!-- Mobile only: the same two links, where a thumb can reach them. -->
  {#if isTop}
    <nav
      class="flex items-center shrink-0 gap-1 border-t border-border bg-background p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
    >
      {#each TABS as tab}
        <Button
          variant={page.url.pathname === tab.href ? 'secondary' : 'ghost'}
          href={tab.href}
          aria-current={page.url.pathname === tab.href ? 'page' : undefined}
          class="h-13 min-w-0 flex-1 flex-col gap-1 px-1 text-xs"
        >
          <tab.icon class="size-5 shrink-0" /> {tab.label}
        </Button>
      {/each}
    </nav>
  {/if}
</div>
