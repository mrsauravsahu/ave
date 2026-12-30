<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import MessagesSquare from '@lucide/svelte/icons/messages-square'
  import { Spinner } from '$lib/components/ui/spinner'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import { onMount } from 'svelte'
  import GeneratePanel from '$lib/GeneratePanel.svelte'
  import { getChats, type ChatSummary } from '$lib/api'

  let chats = $state<ChatSummary[]>([])
  let loading = $state(true)
  let error = $state('')

  const status = (c: ChatSummary) =>
    c.busy ? 'working' : c.asking ? 'needs an answer' : c.project ? 'done' : 'stopped'

  onMount(async () => {
    try {
      chats = await getChats()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      loading = false
    }
  })
</script>

<svelte:head>
  <title>Chats · ave</title>
</svelte:head>

<GeneratePanel />

<section>
  <h2 class="mt-6 mb-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">Chats</h2>
  {#if error}
    <p class="text-sm text-destructive">{error}</p>
  {:else if loading}
    <div class="py-10 flex justify-center"><Spinner class="size-5" /></div>
  {:else if !chats.length}
    <EmptyState
      icon={MessagesSquare}
      title="No chats yet"
      description="Describe the video you want in the box above. Each request becomes a chat you can come back to."
    />
  {:else}
    <div class="flex flex-col gap-2">
      {#each chats as c (c.id)}
        <a
          href="/chats/{encodeURIComponent(c.id)}"
          class="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:border-primary/50"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold">{c.brief ?? 'New chat'}</span>
            <span class="block truncate text-xs text-muted-foreground">
              {status(c)}{c.project ? ` · ${c.project}` : ''}
            </span>
          </span>
          <ChevronRight size={18} class="shrink-0 text-muted-foreground/60" />
        </a>
      {/each}
    </div>
  {/if}
</section>
